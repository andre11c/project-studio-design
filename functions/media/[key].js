export async function onRequestGet(context) {
  const key = context.params.key;
  if (!/^[0-9a-f-]{36}$/i.test(key) || !context.env.MEDIA) return new Response("Не найдено", { status: 404 });
  const object = await context.env.MEDIA.get(key);
  if (!object) return new Response("Не найдено", { status: 404 });
  const headers = new Headers();
  headers.set("content-type", object.httpMetadata?.contentType || "application/octet-stream");
  headers.set("cache-control", "public, max-age=86400");
  headers.set("x-content-type-options", "nosniff");
  return new Response(object.body, { headers });
}
