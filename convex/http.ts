import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { receive } from "./inbound";

const http = httpRouter();
auth.addHttpRoutes(http);

/** Inbound email webhook (Postmark, or a relay posting the same JSON). See inbound.ts. */
http.route({ path: "/inbound-email", method: "POST", handler: receive });

export default http;
