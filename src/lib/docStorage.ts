import { buildBackupFile, parseBackupFile, type BackupData } from './backup';
import { isWordHostAvailable } from './wordBridge';

const NAMESPACE = 'urn:engcalc:data';
const ROOT_TAG = 'engcalcData';

function isDocumentStorageAvailable(): boolean {
  return (
    isWordHostAvailable() &&
    typeof Office !== 'undefined' &&
    Boolean(Office.context) &&
    Boolean(Office.context.document) &&
    Boolean(Office.context.document.customXmlParts)
  );
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function getPartsByNamespace(): Promise<Office.CustomXmlPart[]> {
  return new Promise((resolve, reject) => {
    Office.context.document.customXmlParts.getByNamespaceAsync(NAMESPACE, (result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) {
        resolve(result.value ?? []);
      } else {
        reject(new Error(result.error?.message || '读取 Word 文档数据失败'));
      }
    });
  });
}

function getPartXml(part: Office.CustomXmlPart): Promise<string> {
  return new Promise((resolve, reject) => {
    part.getXmlAsync((result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) {
        resolve(result.value);
      } else {
        reject(new Error(result.error?.message || '读取 Word 文档数据失败'));
      }
    });
  });
}

function addPartXml(xml: string): Promise<void> {
  return new Promise((resolve, reject) => {
    Office.context.document.customXmlParts.addAsync(xml, (result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) {
        resolve();
      } else {
        reject(new Error(result.error?.message || '写入 Word 文档数据失败'));
      }
    });
  });
}

function deletePart(part: Office.CustomXmlPart): Promise<void> {
  return new Promise((resolve, reject) => {
    part.deleteAsync((result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) {
        resolve();
      } else {
        reject(new Error(result.error?.message || '清理旧文档数据失败'));
      }
    });
  });
}

export async function loadDocumentSnapshot(): Promise<BackupData | null> {
  if (!isDocumentStorageAvailable()) return null;
  try {
    const parts = await getPartsByNamespace();
    for (const part of parts) {
      const xml = await getPartXml(part);
      const match = new RegExp(`<${ROOT_TAG}[^>]*>([\\s\\S]*?)</${ROOT_TAG}>`, 'i').exec(xml);
      if (!match) continue;
      const json = decodeBase64Utf8(match[1]);
      const parsed = parseBackupFile(json);
      if (parsed.ok) return parsed.data;
    }
    return null;
  } catch (err) {
    console.warn('[工程计算] 读取 Word 文档数据失败：', err);
    return null;
  }
}

export async function saveDocumentSnapshot(
  data: BackupData
): Promise<{ ok: boolean; message: string }> {
  if (!isDocumentStorageAvailable()) {
    return { ok: false, message: '当前不在 Word 文档中，数据已保存在本机浏览器存储。' };
  }
  try {
    const parts = await getPartsByNamespace();
    for (const part of parts) {
      await deletePart(part);
    }
    const encoded = encodeBase64Utf8(buildBackupFile(data));
    const xml = `<${ROOT_TAG} xmlns="${NAMESPACE}">${encoded}</${ROOT_TAG}>`;
    await addPartXml(xml);
    return { ok: true, message: '已把当前全部数据保存到 Word 文档内部，换电脑打开也能保留。' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `保存到 Word 文档失败：${msg}` };
  }
}
