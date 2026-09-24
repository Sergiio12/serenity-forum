/**
 * Hands a text file to the browser as a download. Meant for content the
 * client already holds (an export fetched with the session header, a
 * generated report), where a plain link would not carry the credentials.
 */
export function saveTextFile(name: string, content: string, type = 'text/plain;charset=UTF-8'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
