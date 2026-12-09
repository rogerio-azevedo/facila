import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { apiRequest } from "@/lib/api/client";
import { AppError } from "@/lib/api/errors";

export async function compressFieldPhoto(uri: string): Promise<{
  uri: string;
  fileSize: number;
}> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: 1600 });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({
    compress: 0.72,
    format: SaveFormat.JPEG,
  });

  const info = await FileSystem.getInfoAsync(saved.uri);
  const fileSize = info.exists && "size" in info ? Number(info.size ?? 0) : 250_000;
  return { uri: saved.uri, fileSize: Math.max(1, fileSize) };
}

export async function pickFieldPhoto(
  source: "camera" | "library",
): Promise<{ uri: string; fileSize: number; fileName: string } | null> {
  const permission =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    throw new AppError(
      "bad_request",
      source === "camera"
        ? "Permita o acesso à câmera para fotografar o serviço."
        : "Permita o acesso à galeria para anexar imagens.",
    );
  }

  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });

  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;

  const compressed = await compressFieldPhoto(asset.uri);
  return {
    uri: compressed.uri,
    fileSize: compressed.fileSize,
    fileName: `evidencia-${Date.now()}.jpg`,
  };
}

export async function uploadLocalFileToR2Presigned(params: {
  serviceOrderId: string;
  localUri: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}): Promise<{ fileKey: string }> {
  const presign = await apiRequest<{
    uploadUrl: string;
    fileKey: string;
    headers: Record<string, string>;
  }>("/api/mobile/v1/uploads/presign", {
    method: "POST",
    body: {
      serviceOrderId: params.serviceOrderId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      fileSize: params.fileSize,
    },
  });

  const uploadRes = await FileSystem.uploadAsync(presign.uploadUrl, params.localUri, {
    httpMethod: "PUT",
    headers: {
      "Content-Type": params.mimeType,
    },
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
  });

  if (uploadRes.status < 200 || uploadRes.status >= 300) {
    throw new AppError(
      "server",
      `Falha ao enviar arquivo para o R2 (HTTP ${uploadRes.status}).`,
      uploadRes.status,
    );
  }

  return { fileKey: presign.fileKey };
}
