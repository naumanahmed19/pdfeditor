import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";

/**
 * The slice of `FileSystemFileHandle` the save flow relies on, backed by a
 * location the Android document picker returned. Android WebView has no File
 * System Access API, so this lets the mobile app share the desktop save path:
 * the first save asks where to write and later saves go straight to that file.
 *
 * The grant behind the location lasts for the app session, so the handle is
 * deliberately not storable — after a restart Save asks again.
 */
export interface MobileFileHandle {
  kind: "file";
  name: string;
  createWritable(): Promise<{
    write(data: BufferSource): Promise<void>;
    close(): Promise<void>;
  }>;
}

function toBytes(data: BufferSource): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(data);
}

function mobileFileHandle(path: string, name: string): MobileFileHandle {
  return {
    kind: "file",
    name,
    async createWritable() {
      let pending: Uint8Array | null = null;
      return {
        async write(data) {
          pending = toBytes(data);
        },
        async close() {
          if (pending) await writeFile(path, pending);
        },
      };
    },
  };
}

/** Ask where to save through the system document picker. Null if cancelled. */
export async function pickMobileSaveFile(
  suggestedName: string,
): Promise<MobileFileHandle | null> {
  const path = await save({
    defaultPath: suggestedName,
    filters: [{ name: "PDF document", extensions: ["pdf"] }],
  });
  return path ? mobileFileHandle(path, suggestedName) : null;
}
