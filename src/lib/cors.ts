import { NextRequest, NextResponse } from "next/server";

export const cors = async (req: NextRequest, next: Function) => {
  if (req.method === "OPTIONS") {
    const response = new NextResponse(null, { status: 204 });
    const origin = req.headers.get("origin");
    const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (origin && (origin === req.nextUrl.origin || allowedOrigins.includes(origin))) {
      response.headers.set("Access-Control-Allow-Origin", origin);
      response.headers.set("Vary", "Origin");
    }
    response.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return response;
  }

  const response = await next(req);
  const origin = req.headers.get("origin");
  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const sameOrigin = origin === req.nextUrl.origin;

  if (origin && (sameOrigin || allowedOrigins.includes(origin))) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
  }

  response.headers.set(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, DELETE, OPTIONS"
  );
  response.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );

  return response;
};
