import type { OpenAPIObject } from "@nestjs/swagger";
export function configureAssistantOpenApi(doc: OpenAPIObject) {
  const schemas = doc.components!.schemas!,
    str = { type: "string" } as const,
    id = { ...str, format: "uuid" },
    time = { ...str, format: "date-time" };
  const obj = (properties: Record<string, any>, required: string[] = []) => ({
    type: "object" as const,
    properties,
    required,
  });
  const array = (items: any) => ({ type: "array" as const, items });
  const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
  schemas.AssistantSource = obj(
    {
      id: str,
      kind: { ...str, enum: ["TITLE", "HELP", "EPISODE", "FEEDBACK"] },
      entityId: str,
      label: str,
      url: {
        ...str,
        description:
          "Relative allowlisted internal path; never a signed media URL.",
      },
      retrievedAt: time,
    },
    ["id", "kind", "entityId", "label", "url", "retrievedAt"],
  );
  schemas.AssistantCard = obj(
    {
      id,
      name: str,
      originalTitle: { ...str, nullable: true },
      kind: { ...str, enum: ["MOVIE", "SERIES"] },
      year: { type: "integer", nullable: true },
      genres: array(obj({ slug: str, name: str }, ["slug", "name"])),
      credits: array(obj({ name: str, role: str }, ["name", "role"])),
      countries: array(str),
      language: { ...str, nullable: true },
      version: str,
      hasPlayableVideo: {
        type: "boolean",
        description:
          "Published metadata can be returned when false; no playback access is implied.",
      },
      synopsis: str,
      url: str,
      matchReasons: array(str),
    },
    ["id", "name", "kind", "year", "url"],
  );
  schemas.AssistantEpisode = obj(
    {
      id,
      titleId: id,
      seasonNumber: { type: "integer" },
      number: { type: "integer" },
      name: str,
      version: str,
      durationSeconds: { type: "number" },
      url: str,
    },
    ["id", "titleId", "seasonNumber", "number", "name", "url"],
  );
  schemas.AssistantMovieRatings = (
    doc.paths["/api/v1/titles/{id}/ratings"]!.get!.responses["200"] as any
  ).content["application/json"].schema;
  schemas.AssistantFeedback = obj(
    {
      titleId: id,
      titleName: str,
      ratings: ref("AssistantMovieRatings"),
      reviews: obj(
        {
          provider: { ...str, enum: ["TMDB"] },
          status: str,
          refreshedAt: { ...time, nullable: true },
          expiresAt: { ...time, nullable: true },
          sourceUrl: { ...str, nullable: true },
          attribution: str,
          scope: { ...str, enum: ["TMDB_USER_REVIEWS"] },
          ratingScale: { type: "integer", enum: [10] },
          hasMore: { type: "boolean" },
          textHidden: { type: "boolean" },
          items: array(
            obj(
              {
                id,
                author: str,
                rating: {
                  type: "number",
                  nullable: true,
                  minimum: 0,
                  maximum: 10,
                },
                language: str,
                sourceUrl: str,
                fetchedAt: time,
                excerpt: {
                  ...str,
                  maxLength: 600,
                  description:
                    "Only when avoidSpoilers=false; plain text, never an AI summary.",
                },
                truncated: { type: "boolean" },
              },
              ["id", "author", "rating", "sourceUrl", "fetchedAt"],
            ),
          ),
        },
        ["provider", "status", "items", "textHidden", "hasMore", "attribution"],
      ),
    },
    ["titleId", "titleName", "ratings", "reviews"],
  );
  schemas.AssistantWebReference = obj(
    {
      id: str,
      title: str,
      description: str,
      excerpt: str,
      url: str,
      revisionUrl: str,
      language: { ...str, enum: ["vi", "en"] },
      retrievedAt: time,
      updatedAt: { ...time, nullable: true },
      availableOnPlatform: {
        type: "boolean",
        nullable: true,
        description:
          "Always null: external reference, not a catalog availability claim.",
      },
      localTitleId: { ...id, nullable: true },
    },
    [
      "id",
      "title",
      "description",
      "excerpt",
      "url",
      "revisionUrl",
      "language",
      "retrievedAt",
      "updatedAt",
      "availableOnPlatform",
      "localTitleId",
    ],
  );
  schemas.AssistantWebSearch = obj(
    {
      provider: { ...str, enum: ["WIKIPEDIA"] },
      policyVersion: { ...str, enum: ["wikipedia-v1"] },
      status: {
        ...str,
        enum: [
          "FOUND",
          "EMPTY",
          "UNAVAILABLE",
          "SKIPPED",
          "EXPIRED",
          "DISABLED",
        ],
      },
      reason: str,
      retrievedAt: time,
      expiresAt: time,
      textHidden: { type: "boolean" },
      answerUsed: {
        type: "boolean",
        description:
          "Answer uses this source with citation [1]; bounded public source data may be passed to Gemini as untrusted context when configured.",
      },
      results: array(ref("AssistantWebReference")),
    },
    [
      "provider",
      "policyVersion",
      "status",
      "retrievedAt",
      "expiresAt",
      "textHidden",
      "results",
    ],
  );
  schemas.AssistantGeneration = obj(
    {
      provider: { ...str, enum: ["GEMINI", "TEMPLATE"] },
      status: { ...str, enum: ["GENERATED", "FALLBACK"] },
      reason: str,
      model: str,
      references: array(
        obj({ id: str, label: str, url: str }, ["id", "label", "url"]),
      ),
    },
    ["provider", "status"],
  );
  schemas.AssistantResult = obj(
    {
      kind: { ...str, enum: ["FOUND", "EMPTY", "HELP", "NEEDS_INPUT"] },
      answer: str,
      cards: array(ref("AssistantCard")),
      feedback: array(ref("AssistantFeedback")),
      webSearch: ref("AssistantWebSearch"),
      generation: ref("AssistantGeneration"),
      episodes: array(ref("AssistantEpisode")),
      sources: array(ref("AssistantSource")),
      warnings: array(str),
      appliedFilters: ref("AssistantFiltersDto"),
      notices: array(str),
      retrieval: obj({
        method: { ...str, nullable: true },
        query: { ...str, nullable: true },
        cacheHit: { type: "boolean" },
      }),
    },
    ["kind", "answer", "cards", "episodes", "sources", "warnings"],
  );
  schemas.AssistantRun = obj(
    {
      id,
      status: {
        ...str,
        enum: [
          "QUEUED",
          "RUNNING",
          "SUCCEEDED",
          "FAILED",
          "CANCELLED",
          "TIMED_OUT",
        ],
      },
      message: str,
      contextTitleId: { ...id, nullable: true },
      parentRunId: { ...id, nullable: true },
      createdAt: time,
      expiresAt: time,
      errorCode: { ...str, nullable: true },
      result: { ...ref("AssistantResult"), nullable: true },
      engine: { ...str, enum: ["CATALOG", "OLLAMA"], nullable: true },
      userFeedback: { ...ref("AssistantUserFeedback"), nullable: true },
      durationMs: {
        type: "number",
        nullable: true,
        description: "Execution time after claim.",
      },
      totalDurationMs: {
        type: "number",
        nullable: true,
        description: "Time from creation to completion, including queue wait.",
      },
    },
    ["id", "status", "message", "createdAt", "expiresAt"],
  );
  schemas.AssistantUserFeedback = obj(
    {
      rating: { ...str, enum: ["UP", "DOWN"] },
      reason: {
        ...str,
        nullable: true,
        enum: [
          "NOT_RELEVANT",
          "WRONG_FILTER",
          "MISSING_DATA",
          "TOO_SLOW",
          "OTHER",
          null,
        ],
      },
      updatedAt: time,
    },
    ["rating", "reason", "updatedAt"],
  );
  schemas.AssistantCapabilities = obj(
    {
      enabled: { type: "boolean" },
      engine: { ...str, enum: ["CATALOG", "OLLAMA"] },
      scope: { ...str, enum: ["PUBLIC_CATALOG_HELP_AND_FEEDBACK"] },
      retentionDays: { type: "integer", enum: [7] },
      maxContextTurns: { type: "integer", enum: [5] },
      fastPath: { type: "boolean" },
      semanticSearch: { type: "boolean" },
      webSearch: { type: "boolean" },
      webSearchProvider: { ...str, enum: ["WIKIPEDIA"] },
      answerGenerator: { ...str, enum: ["GEMINI", "TEMPLATE"] },
    },
    ["enabled", "engine", "scope", "retentionDays", "maxContextTurns"],
  );
  const response = (
    path: string,
    method: string,
    status: number,
    schema: any,
  ) => {
    const op = (doc.paths["/api/v1" + path] as any)?.[method];
    if (op)
      op.responses[status] = {
        description: "Validated owner-scoped assistant data.",
        content: { "application/json": { schema } },
      };
  };
  response(
    "/assistant/runs/{id}/feedback",
    "put",
    200,
    ref("AssistantUserFeedback"),
  );
  response("/assistant/capabilities", "get", 200, ref("AssistantCapabilities"));
  response("/assistant/runs", "post", 202, ref("AssistantRun"));
  response("/assistant/runs/{id}", "get", 200, ref("AssistantRun"));
  response(
    "/assistant/runs",
    "get",
    200,
    obj(
      {
        data: array(ref("AssistantRun")),
        page: obj(
          {
            limit: { type: "integer" },
            hasMore: { type: "boolean" },
            nextCursor: { ...str, nullable: true },
          },
          ["limit", "hasMore", "nextCursor"],
        ),
      },
      ["data", "page"],
    ),
  );
}
