/**
 * File オブジェクトから UTF-8 テキストを読み込む共通ヘルパー。
 * File.prototype.text() を優先し、非対応環境では FileReader へフォールバックする。
 */
export async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました'));
    reader.readAsText(file, 'UTF-8');
  });
}
