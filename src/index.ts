import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-loc-photos";
const VERSION = "0.1.0";
const SUBJECT_KIND = "loc.photo";
const DEFAULT_API_URL = "https://www.loc.gov";
const DEFAULT_FORMAT = "photos";
const DEFAULT_QUERY = "baseball";

interface Config {
  apiUrl: string;
  format: string;
  query: string;
  localQuery?: string;
  limit: number;
}

interface LocPhotoItem {
  id?: string;
  title?: string;
  date?: string;
  created?: string;
  modified?: string;
  summary?: string;
  part_of?: string;
  medium?: string[];
  format?: string[];
  language?: string[];
  link?: string;
  repository?: string;
  rights_advisory?: string;
  rights_information?: string;
  service_low?: string;
  service_medium?: string;
  source_collection?: string[];
  subject_headings?: string[];
  subjects?: string[];
}

interface LocPhoto {
  id?: string;
  title?: string;
  date?: string;
  dates?: string[];
  description?: string[];
  digitized?: boolean;
  access_restricted?: boolean;
  contributor?: string[];
  partof?: string[];
  subject?: string[];
  location?: string[];
  online_format?: string[];
  image_url?: string[];
  aka?: string[];
  group?: string[];
  extract_timestamp?: string;
  url?: string;
  item?: LocPhotoItem;
}

interface LocSearchResponse {
  results?: LocPhoto[];
}

interface LocItemResponse {
  item?: LocPhotoItem & {
    id?: string;
    title?: string;
  };
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("LOC_API_URL"), DEFAULT_API_URL),
    format: optionalEnv("LOC_FORMAT") ?? DEFAULT_FORMAT,
    query: optionalEnv("LOC_QUERY") ?? DEFAULT_QUERY,
    localQuery: optionalEnv("LOC_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("LOC_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function firstString(value: string[] | string | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function controlNumberFromValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const itemMatch = value.match(/\/item\/([^/?#]+)\/?/);
  if (itemMatch?.[1]) return itemMatch[1];
  const lccnMatch = value.match(/lccn\.loc\.gov\/([^/?#]+)/);
  if (lccnMatch?.[1]) return lccnMatch[1];
  if (/^[A-Za-z0-9_.-]+$/.test(value)) return value;
  return undefined;
}

function locControlNumber(record: LocPhoto): string {
  const candidates = [record.item?.id, record.id, record.url, ...(record.aka ?? [])];
  for (const candidate of candidates) {
    const controlNumber = controlNumberFromValue(candidate);
    if (controlNumber) return controlNumber;
  }
  return "";
}

function photoSubjectId(controlNumber: string): string {
  return `${SUBJECT_KIND}:${encodePart(controlNumber)}`;
}

function parsePhotoSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!/^[A-Za-z0-9_.-]+$/.test(value)) throw new Error(`expected id '${SUBJECT_KIND}:<control-number>', got '${id}'`);
  return value;
}

function titleFromRecord(record: LocPhoto): string {
  return record.title ?? record.item?.title ?? locControlNumber(record);
}

function descriptionFromRecord(record: LocPhoto): string | undefined {
  return firstString(record.description) ?? record.item?.summary ?? record.item?.part_of;
}

function imageUrlFromRecord(record: LocPhoto): string | undefined {
  return firstString(record.image_url) ?? record.item?.service_medium ?? record.item?.service_low;
}

function nativeStatus(record: LocPhoto): string {
  if (record.access_restricted) return "restricted-photo";
  if (record.digitized || imageUrlFromRecord(record)) return "digitized-photo";
  return "photo";
}

function statusFromRecord(record: LocPhoto): SubjectStatus {
  if (!locControlNumber(record)) return "ready";
  if (record.access_restricted) return "blocked";
  return "done";
}

function priorityFromRecord(record: LocPhoto): number {
  if (record.access_restricted) return 4;
  if (record.digitized || imageUrlFromRecord(record)) return 2;
  return 3;
}

function labelsFromRecord(record: LocPhoto): string[] {
  const labels = new Set<string>(["loc", "library-of-congress", "photo", nativeStatus(record)]);
  if (record.digitized) labels.add("digitized");
  if (imageUrlFromRecord(record)) labels.add("image");
  const collection = firstString(record.partof) ?? record.item?.part_of ?? firstString(record.item?.source_collection);
  if (collection) labels.add(`collection:${normalizeLabelValue(collection)}`);
  const contributor = firstString(record.contributor);
  if (contributor) labels.add(`contributor:${normalizeLabelValue(contributor)}`);
  const format = firstString(record.online_format) ?? firstString(record.item?.format);
  if (format) labels.add(`format:${normalizeLabelValue(format)}`);
  return [...labels];
}

function canonicalUrl(config: Config, record: LocPhoto): string | undefined {
  const id = record.id;
  if (id?.startsWith("http://") || id?.startsWith("https://")) return id.replace(/^http:/, "https:");
  const controlNumber = locControlNumber(record);
  return controlNumber ? `${config.apiUrl}/item/${encodePart(controlNumber)}/` : undefined;
}

function subjectFromRecord(config: Config, record: LocPhoto, fetchedAt = new Date().toISOString()): Subject {
  const controlNumber = locControlNumber(record);
  return {
    id: photoSubjectId(controlNumber),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: fetchedAt,
    updated_at: record.item?.modified ?? record.extract_timestamp ?? fetchedAt,
    labels: labelsFromRecord(record),
    assignee: firstString(record.contributor) ?? firstString(record.partof) ?? record.item?.part_of,
    url: canonicalUrl(config, record),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      control_number: controlNumber,
      date: record.date ?? record.item?.date,
      dates: record.dates,
      digitized: record.digitized,
      access_restricted: record.access_restricted,
      contributor: record.contributor,
      partof: record.partof,
      subject: record.subject ?? record.item?.subjects ?? record.item?.subject_headings,
      location: record.location,
      online_format: record.online_format,
      image_url: imageUrlFromRecord(record),
      item: record.item,
      raw: record,
    },
  };
}

function recordsFromSearchResponse(response: LocSearchResponse): LocPhoto[] {
  return response.results ?? [];
}

function photoFromItemResponse(response: LocItemResponse): LocPhoto {
  const item = response.item ?? {};
  const imageUrls = [item.service_low, item.service_medium].filter((value): value is string => Boolean(value));
  return {
    id: item.id,
    title: item.title,
    date: item.date,
    description: item.summary ? [item.summary] : undefined,
    digitized: imageUrls.length > 0,
    image_url: imageUrls,
    item,
  };
}

function matchesConfiguredFilters(config: Config, record: LocPhoto): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    locControlNumber(record),
    titleFromRecord(record),
    descriptionFromRecord(record),
    record.date,
    record.dates?.join(" "),
    record.contributor?.join(" "),
    record.partof?.join(" "),
    record.subject?.join(" "),
    record.item?.subjects?.join(" "),
    record.item?.subject_headings?.join(" "),
    record.item?.part_of,
    record.item?.repository,
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: LocPhoto, params: SubjectListParams): boolean {
  if (!locControlNumber(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class LocPhotosClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, configure?: (url: URL) => void): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    configure?.(url);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Library of Congress API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<LocPhoto[]> {
    const response = await this.requestJson<LocSearchResponse>(`/${encodePart(this.config.format)}/`, (url) => {
      url.searchParams.set("q", this.config.query);
      url.searchParams.set("fo", "json");
      url.searchParams.set("c", String(this.config.limit));
      url.searchParams.set("at", "results,pagination");
    });
    return recordsFromSearchResponse(response);
  }

  async get(controlNumber: string): Promise<LocPhoto> {
    const response = await this.requestJson<LocItemResponse>(`/item/${encodePart(controlNumber)}/`, (url) => {
      url.searchParams.set("fo", "json");
      url.searchParams.set("at", "item");
    });
    return photoFromItemResponse(response);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: LocPhotosClient; config: Config } | null = null;
  const runtime = (): { client: LocPhotosClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new LocPhotosClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parsePhotoSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["photo", "digitized-photo", "restricted-photo"],
        status_dispatch_hints: [{ native_status: "digitized-photo", status: "done" }],
        custom_fields: ["control_number", "date", "dates", "digitized", "access_restricted", "contributor", "partof", "subject", "location", "online_format", "image_url", "item", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  LocPhotosClient,
  canonicalUrl,
  controlNumberFromValue,
  descriptionFromRecord,
  firstString,
  imageUrlFromRecord,
  labelsFromRecord,
  locControlNumber,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parsePhotoSubjectId,
  photoFromItemResponse,
  photoSubjectId,
  priorityFromRecord,
  recordsFromSearchResponse,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Library of Congress photos subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "LOC_QUERY", description: `Optional Library of Congress photo search query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "LOC_FORMAT", description: `Optional Library of Congress search format path. Defaults to ${DEFAULT_FORMAT}.`, required: false },
    { name: "LOC_API_URL", description: `Optional Library of Congress API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "LOC_LOCAL_QUERY", description: "Optional local text query applied to photos after fetch.", required: false },
    { name: "LOC_LIMIT", description: "Optional maximum photo count from 1 to 100. Defaults to 25.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
