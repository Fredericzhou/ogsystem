export async function handleScheduleRoutes({ request, response, url, readBody, sendJson, errorStatus, useCases }) {
  const collection = url.pathname.match(/^\/api\/v2\/projects\/([a-z0-9-]+)\/tasks\/([A-Za-z0-9._-]+)\/schedules$/);
  if (collection && request.method === "GET") {
    try { sendJson(response, 200, { schedules: await useCases.listSchedules(collection[1], collection[2]) }); }
    catch (error) { sendJson(response, errorStatus(error), { error: error instanceof Error ? error.message : "Unable to list schedules." }); }
    return true;
  }
  if (collection && request.method === "POST") {
    try { sendJson(response, 201, await useCases.createSchedule(collection[1], collection[2], await readBody(request))); }
    catch (error) { sendJson(response, errorStatus(error), { error: error instanceof Error ? error.message : "Unable to create schedule." }); }
    return true;
  }
  const item = url.pathname.match(/^\/api\/v2\/projects\/([a-z0-9-]+)\/tasks\/([A-Za-z0-9._-]+)\/schedules\/([A-Za-z0-9._-]+)$/);
  if (!item) return false;
  try {
    if (request.method === "PATCH") sendJson(response, 200, await useCases.updateSchedule(item[1], item[3], await readBody(request), item[2]));
    else if (request.method === "DELETE") sendJson(response, 200, await useCases.deleteSchedule(item[1], item[3], item[2]));
    else return false;
    return true;
  } catch (error) { sendJson(response, errorStatus(error), { error: error instanceof Error ? error.message : "Unable to update schedule." }); return true; }
}
