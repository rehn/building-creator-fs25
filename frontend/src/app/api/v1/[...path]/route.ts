// The token API (/api/v1) belongs to the Go API, which keeps the building's model files. This only passes requests on, with the token
// (the general /api proxy never forwards Authorization), for programs that use this app's address instead of the API's port.
// GET reads; POST and PUT are what a token that may write uses (POST /buildings, PUT .../model, POST /folders/rename); DELETE is for only a building the API generated
// (the backend enforces it: a write token, 404 not_found for one made by hand, 409 edited unless force=true). Never PATCH: a token never changes or deletes what a person made.
// (POST /api/v1/generate is the web app's own route and wins over this one.)
import type { NextRequest } from "next/server";
import { passV1 } from "@/lib/v1.mjs";

export const dynamic = "force-dynamic";

const API_URL = process.env.API_URL || "http://localhost:8080";

const pass = (req: NextRequest): Promise<Response> => passV1(req, API_URL);

export { pass as GET, pass as POST, pass as PUT, pass as DELETE, pass as OPTIONS };
