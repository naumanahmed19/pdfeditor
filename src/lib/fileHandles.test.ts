import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  pruneFileHandles,
  recallFileHandle,
  rememberFileHandle,
} from "./fileHandles";

// fake-indexeddb structured-clones values like a browser does, so a plain
// data object stands in for a FileSystemFileHandle here.
const handle = (name: string) => ({ kind: "file", name });

describe("remembered file handles", () => {
  it("returns the handle stored for a document", async () => {
    await rememberFileHandle("doc-a", handle("a.pdf"));
    expect(await recallFileHandle("doc-a")).toEqual(handle("a.pdf"));
  });

  it("returns null for a document with no remembered file", async () => {
    expect(await recallFileHandle("never-seen")).toBeNull();
  });

  it("replaces the handle when the document is saved elsewhere", async () => {
    await rememberFileHandle("doc-b", handle("old.pdf"));
    await rememberFileHandle("doc-b", handle("new.pdf"));
    expect(await recallFileHandle("doc-b")).toEqual(handle("new.pdf"));
  });

  it("does not throw for a value the database cannot store", async () => {
    await expect(
      rememberFileHandle("doc-c", { write: () => {} }),
    ).resolves.toBeUndefined();
    expect(await recallFileHandle("doc-c")).toBeNull();
  });

  it("forgets handles whose documents are gone", async () => {
    await rememberFileHandle("keep", handle("keep.pdf"));
    await rememberFileHandle("drop", handle("drop.pdf"));
    await pruneFileHandles(["keep"]);
    expect(await recallFileHandle("keep")).toEqual(handle("keep.pdf"));
    expect(await recallFileHandle("drop")).toBeNull();
  });
});
