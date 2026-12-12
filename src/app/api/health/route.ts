import prisma from "../../../../prisma";

export const dynamic = "force-dynamic";

const noStoreHeaders = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const healthCheckToken = process.env.HEALTH_CHECK_TOKEN;
  if (healthCheckToken) {
    const authorization = request.headers.get("authorization");
    if (authorization !== `Bearer ${healthCheckToken}`) {
      return Response.json(
        { status: "unauthorized" },
        { status: 401, headers: noStoreHeaders }
      );
    }
  }

  try {
    await prisma.$runCommandRaw({ ping: 1 });

    return Response.json(
      { status: "ok" },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Health check database connection failed:", error);

    return Response.json(
      { status: "error" },
      { status: 503, headers: noStoreHeaders }
    );
  }
}
