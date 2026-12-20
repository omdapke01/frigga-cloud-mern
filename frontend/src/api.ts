export async function api<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch("/api" + path, {
    method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + sessionStorage.getItem("jwt") },
    body: JSON.stringify(data)
  });
  const body = await response.json().catch(() => null);
  if (response.status === 401 && !path.startsWith("/auth")) window.dispatchEvent(new Event("expired"));
  if (!response.ok || !body) throw new Error(body?.message || "Cannot reach the API. Check the server and try again.");
  return body;
}
