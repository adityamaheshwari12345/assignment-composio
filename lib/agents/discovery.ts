import { z } from "zod";

export const DiscoverySchema = z.object({
  status: z.enum(["identified", "ambiguous", "not_found"]),
  appName: z.string(),
  slug: z.string().describe("lowercase-hyphenated short name, e.g. 'asana'"),
  category: z.string().describe("e.g. Project management, Communication, Developer tools, Email, Productivity"),
  officialWebsite: z.string().nullable(),
  developerDocsUrl: z.string().nullable(),
  developerPortalUrl: z.string().nullable().describe("Console where developers manage apps"),
  appRegistrationUrl: z.string().nullable().describe("URL to create a new OAuth app, if documented"),
  oauthSupport: z.enum(["supported", "unsupported", "unknown"]),
  authMethods: z.array(z.string()),
  hasPublicDeveloperDocs: z.boolean(),
  candidates: z
    .array(z.object({ name: z.string(), website: z.string(), description: z.string() }))
    .describe("Only when status is ambiguous"),
  summary: z.string(),
  uncertainties: z.array(z.string()),
});
export type Discovery = z.infer<typeof DiscoverySchema>;

export const DISCOVERY_EXTRACT_SYSTEM =
  "You convert research notes into a strict JSON record. Use only facts present in the notes and the list of retrieved URLs. Use null for anything not established. Never invent URLs.";
