import { describe, expect, it } from "vitest";
import { mayBeEditorCommand, parseEditorToolCall } from "./aiTools";

describe("editor tool routing", () => {
  it("parses Qwen/OpenAI-style tool calls", () => {
    expect(
      parseEditorToolCall(
        '<tool_call>{"name":"navigate_to_page","arguments":{"page":3}}</tool_call>',
      ),
    ).toEqual({ name: "navigate_to_page", arguments: { page: 3 } });
  });

  it("parses Gemma-native calls", () => {
    expect(parseEditorToolCall("call:fit_view{mode:<escape>width<escape>}")).toEqual({
      name: "fit_view",
      arguments: { mode: "width" },
    });
  });

  it("parses and bounds document searches", () => {
    expect(
      parseEditorToolCall(
        '<tool_call>{"name":"search_document","arguments":{"query":"annual revenue"}}</tool_call>',
      ),
    ).toEqual({ name: "search_document", arguments: { query: "annual revenue" } });
  });

  it("rejects unknown tools and unsafe arguments", () => {
    expect(parseEditorToolCall('{"name":"delete_document","arguments":{}}')).toBeNull();
    expect(
      parseEditorToolCall('{"name":"set_zoom","arguments":{"percent":9999}}'),
    ).toBeNull();
  });

  it("completes a recognised tool whose arguments the model left empty", () => {
    const state = { currentPage: 2, totalPages: 5 };
    expect(
      parseEditorToolCall('{"name":"set_zoom","arguments":{}}', "zoom to 150%", state),
    ).toEqual({ name: "set_zoom", arguments: { percent: 150 } });
    expect(
      parseEditorToolCall(
        '```json\n{"name":"search_document","arguments":{}}\n```',
        "search for buyback in this document",
        state,
      ),
    ).toEqual({ name: "search_document", arguments: { query: "buyback" } });
    expect(
      parseEditorToolCall('{"name":"fit_view","arguments":{}}', "fit to width", state),
    ).toEqual({ name: "fit_view", arguments: { mode: "width" } });
    // Malformed JSON with a readable tool name.
    expect(
      parseEditorToolCall('{"name":"navigate_to_page","arguments":}', "next page", state),
    ).toEqual({ name: "navigate_to_page", arguments: { page: 3 } });
  });

  it("reads the first object when the model appends extra text", () => {
    expect(
      parseEditorToolCall(
        '{"name":"search_document","arguments":{"query":"buyback amount"}}; "go to page 2" -> {"name":"navigate_to_page","arguments":{"page":2}}',
        "find the buyback amount",
      ),
    ).toEqual({ name: "search_document", arguments: { query: "buyback amount" } });
  });

  it("resolves relative page moves from editor state, not the model", () => {
    expect(
      parseEditorToolCall(
        '{"name":"navigate_to_page","arguments":{"page":3}}',
        "next page",
        { currentPage: 1, totalPages: 3 },
      ),
    ).toEqual({ name: "navigate_to_page", arguments: { page: 2 } });
  });

  it("does not invent arguments the command never stated", () => {
    expect(
      parseEditorToolCall('{"name":"fit_view","arguments":{}}', "zoom to 150%"),
    ).toBeNull();
    expect(
      parseEditorToolCall('{"name":"set_zoom","arguments":{}}', "zoom to 9999%"),
    ).toBeNull();
    expect(
      parseEditorToolCall('{"name":"delete_document","arguments":{}}', "find revenue"),
    ).toBeNull();
  });

  it("gates commands without treating document questions as actions", () => {
    expect(mayBeEditorCommand("zoom to 150 percent")).toBe(true);
    expect(mayBeEditorCommand("nevigate to 50")).toBe(true);
    expect(mayBeEditorCommand("highlight every invoice number")).toBe(true);
    expect(mayBeEditorCommand("what does page 3 say?")).toBe(false);
  });
});
