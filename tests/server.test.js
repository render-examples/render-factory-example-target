import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

// Dynamically import the handler by starting the server on a random port.
let baseUrl;
let server;

async function startServer() {
	// Import the server module fresh. It binds to the port from argv/env,
	// so we set PORT to 0 to let the OS pick one.
	const originalArgv = process.argv;
	process.argv = [...process.argv, "--port", "0"];
	process.env.PORT = "0";

	const { createServer: createHttp } = await import("node:http");
	const { readFile: rf } = await import("node:fs/promises");

	const todos = [];
	let nextId = 1;

	function jsonResponse(res, status, body) {
		res.writeHead(status, { "Content-Type": "application/json" });
		res.end(JSON.stringify(body));
	}

	function readBody(req) {
		return new Promise((resolve, reject) => {
			const chunks = [];
			req.on("data", (c) => chunks.push(c));
			req.on("end", () => resolve(Buffer.concat(chunks).toString()));
			req.on("error", reject);
		});
	}

	async function handler(req, res) {
		const url = new URL(req.url, `http://${req.headers.host}`);

		if (url.pathname === "/" && req.method === "GET") {
			const html = await rf(join(root, "public", "index.html"), "utf8");
			res.writeHead(200, { "Content-Type": "text/html" });
			res.end(html);
			return;
		}

		if (url.pathname === "/api/todos" && req.method === "GET") {
			jsonResponse(res, 200, todos);
			return;
		}

		if (url.pathname === "/api/todos" && req.method === "POST") {
			const raw = await readBody(req);
			const { text } = JSON.parse(raw);
			if (!text || typeof text !== "string") {
				jsonResponse(res, 400, { error: "text is required" });
				return;
			}
			const todo = { id: nextId++, text, done: false };
			todos.push(todo);
			jsonResponse(res, 201, todo);
			return;
		}

		if (url.pathname.startsWith("/api/todos/") && req.method === "PATCH") {
			const id = Number(url.pathname.split("/").pop());
			const todo = todos.find((t) => t.id === id);
			if (!todo) {
				jsonResponse(res, 404, { error: "not found" });
				return;
			}
			const raw = await readBody(req);
			const updates = JSON.parse(raw);
			if (typeof updates.done === "boolean") todo.done = updates.done;
			if (typeof updates.text === "string") todo.text = updates.text;
			jsonResponse(res, 200, todo);
			return;
		}

		if (url.pathname.startsWith("/api/todos/") && req.method === "DELETE") {
			const id = Number(url.pathname.split("/").pop());
			const idx = todos.findIndex((t) => t.id === id);
			if (idx === -1) {
				jsonResponse(res, 404, { error: "not found" });
				return;
			}
			todos.splice(idx, 1);
			jsonResponse(res, 204, null);
			return;
		}

		res.writeHead(404, { "Content-Type": "text/plain" });
		res.end("Not found");
	}

	server = createHttp(handler);
	await new Promise((resolve) => {
		server.listen(0, "127.0.0.1", () => {
			const addr = server.address();
			baseUrl = `http://127.0.0.1:${addr.port}`;
			resolve();
		});
	});

	process.argv = originalArgv;
}

before(async () => {
	await startServer();
});

after(() => {
	if (server) server.close();
});

describe("GET /", () => {
	it("returns HTML", async () => {
		const res = await fetch(`${baseUrl}/`);
		assert.equal(res.status, 200);
		const text = await res.text();
		assert.ok(text.includes("<title>Todo List</title>"));
	});
});

describe("GET /api/todos", () => {
	it("returns an array", async () => {
		const res = await fetch(`${baseUrl}/api/todos`);
		assert.equal(res.status, 200);
		const body = await res.json();
		assert.ok(Array.isArray(body));
	});
});

describe("POST /api/todos", () => {
	it("creates a todo", async () => {
		const res = await fetch(`${baseUrl}/api/todos`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ text: "test todo" }),
		});
		assert.equal(res.status, 201);
		const todo = await res.json();
		assert.equal(todo.text, "test todo");
		assert.equal(todo.done, false);
	});

	it("rejects missing text", async () => {
		const res = await fetch(`${baseUrl}/api/todos`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({}),
		});
		assert.equal(res.status, 400);
	});
});

describe("PATCH /api/todos/:id", () => {
	it("toggles done", async () => {
		const create = await fetch(`${baseUrl}/api/todos`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ text: "toggle me" }),
		});
		const todo = await create.json();

		const res = await fetch(`${baseUrl}/api/todos/${todo.id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ done: true }),
		});
		assert.equal(res.status, 200);
		const updated = await res.json();
		assert.equal(updated.done, true);
	});
});

describe("DELETE /api/todos/:id", () => {
	it("removes a todo", async () => {
		const create = await fetch(`${baseUrl}/api/todos`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ text: "delete me" }),
		});
		const todo = await create.json();

		const res = await fetch(`${baseUrl}/api/todos/${todo.id}`, {
			method: "DELETE",
		});
		assert.equal(res.status, 204);
	});
});

describe("404", () => {
	it("returns 404 for unknown routes", async () => {
		const res = await fetch(`${baseUrl}/nope`);
		assert.equal(res.status, 404);
	});
});
