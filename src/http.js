import { databases, dockerModes, groupLabels, laravelVersions, listPackageGroups, packages, presets, projectCreators, starterKits, testFrameworks } from "./catalog.js";

export function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  response.end(body);
}

export async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

export function catalogPayload() {
  return {
    laravelVersions,
    databases,
    starterKits,
    testFrameworks,
    projectCreators,
    dockerModes,
    presets,
    packages,
    groups: listPackageGroups(),
    groupLabels
  };
}
