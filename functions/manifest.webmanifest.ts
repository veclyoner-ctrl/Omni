import {
  OMNI_CANONICAL_MANIFEST_JSON,
  OMNI_MANIFEST_HEADERS,
} from "../src/utils/pwaManifest.ts";

export async function onRequestGet(): Promise<Response> {
  return new Response(OMNI_CANONICAL_MANIFEST_JSON, {
    status: 200,
    headers: OMNI_MANIFEST_HEADERS,
  });
}

export async function onRequestHead(): Promise<Response> {
  return new Response(null, {
    status: 200,
    headers: OMNI_MANIFEST_HEADERS,
  });
}
