import { describe, expect, it } from "vitest";
import {
  controlNumberFromValue,
  descriptionFromRecord,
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
} from "./index";

const config = {
  apiUrl: "https://www.loc.gov",
  format: "photos",
  query: "baseball",
  limit: 25,
};

const photo = {
  id: "http://www.loc.gov/item/2014690243/",
  title: "[American League baseball owners (baseball)]",
  date: "1911-01-01",
  dates: ["1911"],
  description: ["1 negative : glass ; 5 x 7 in. or smaller. | Photograph shows American League baseball executives."],
  digitized: true,
  access_restricted: false,
  contributor: ["bain news service"],
  partof: ["prints & photographs online catalog (library of congress)", "bain collection"],
  online_format: ["image"],
  image_url: ["https://tile.loc.gov/storage-services/service/pnp/ggbain/10200/10259_150px.jpg#h=110&w=150"],
  item: {
    id: "2014690243",
    title: "[American League baseball owners (baseball)]",
    date: "[1911 Dec. 15]",
    modified: "2018-01-30T03:50:49Z",
    part_of: "Bain News Service photograph collection",
    format: ["still image"],
    subjects: ["Baseball"],
    service_medium: "https://tile.loc.gov/storage-services/service/pnp/ggbain/10200/10259r.jpg",
  },
};

describe("Library of Congress photo helpers", () => {
  it("builds ids", () => {
    expect(photoSubjectId("2014690243")).toBe("loc.photo:2014690243");
    expect(parsePhotoSubjectId("loc.photo:2014690243")).toBe("2014690243");
    expect(() => parsePhotoSubjectId("loc.photo:not/valid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, photo, "2026-05-29T19:45:00Z");
    expect(subject.id).toBe("loc.photo:2014690243");
    expect(subject.kind).toBe("loc.photo");
    expect(subject.title).toBe("[American League baseball owners (baseball)]");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("digitized-photo");
    expect(subject.assignee).toBe("bain news service");
    expect(subject.priority).toBe(2);
    expect(subject.url).toBe("https://www.loc.gov/item/2014690243/");
    expect(subject.custom?.control_number).toBe("2014690243");
  });

  it("extracts photo fields", () => {
    expect(controlNumberFromValue("http://www.loc.gov/item/2014690243/")).toBe("2014690243");
    expect(locControlNumber(photo)).toBe("2014690243");
    expect(titleFromRecord(photo)).toBe("[American League baseball owners (baseball)]");
    expect(descriptionFromRecord(photo)).toContain("Photograph shows American League");
    expect(imageUrlFromRecord(photo)).toContain("10259_150px.jpg");
    expect(nativeStatus(photo)).toBe("digitized-photo");
    expect(statusFromRecord({ ...photo, access_restricted: true })).toBe("blocked");
    expect(priorityFromRecord({ ...photo, access_restricted: true })).toBe(4);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(photo)).toEqual([
      "loc",
      "library-of-congress",
      "photo",
      "digitized-photo",
      "digitized",
      "image",
      "collection:prints-photographs-online-catalog-library-of-congress",
      "contributor:bain-news-service",
      "format:image",
    ]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "baseball executives" }, photo)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, photo)).toBe(false);
    expect(matchesFilters(config, photo, { labels_all: ["loc", "image"] })).toBe(true);
  });

  it("normalizes API responses", () => {
    expect(recordsFromSearchResponse({ results: [photo] })).toEqual([photo]);
    expect(photoFromItemResponse({ item: { id: "http://www.loc.gov/item/2014690243/", title: "Example", summary: "Summary", service_low: "https://example.test/low.jpg" } })).toMatchObject({
      id: "http://www.loc.gov/item/2014690243/",
      title: "Example",
      digitized: true,
      image_url: ["https://example.test/low.jpg"],
    });
  });
});
