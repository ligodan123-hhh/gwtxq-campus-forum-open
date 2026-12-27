import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { dataRequestsApi } from "@/api/endpoints";

/** Keep personal data in memory until the user chooses its destination. */
export async function saveAccountExport(id: string, check: () => void) {
  check();
  if (Platform.OS !== "android") throw new Error("请在网页版的数据与隐私页面下载 JSON。");
  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  check();
  if (!permission.granted) return "cancelled" as const;
  const payload = await dataRequestsApi.downloadExport(id);
  check();
  if (payload?.manifest?.format !== "json" || !payload.data || typeof payload.data !== "object") {
    throw new Error("服务端未返回完整的 JSON 数据，请刷新后重试。");
  }
  let fileUri: string | undefined;
  try {
    // SAF appends the extension from MIME type; do not add a second .json.
    fileUri = await FileSystem.StorageAccessFramework.createFileAsync(permission.directoryUri, `campus-data-${id}`, "application/json");
    check();
    await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(payload, null, 2), { encoding: FileSystem.EncodingType.UTF8 });
    check();
    return "saved" as const;
  } catch (error) {
    if (fileUri) await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => undefined);
    throw error;
  }
}
