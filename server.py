#!/usr/bin/env python3
"""Lightweight local HTTP server for TITAN HAUL 3D (ES Modules)."""
import http.server
import socketserver
import os

PORT = 8080
HOST = "127.0.0.1"

class GameHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
    }

if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer((HOST, PORT), GameHandler) as httpd:
        print(f"TITAN HAUL 3D running at http://{HOST}:{PORT}/")
        httpd.serve_forever()
