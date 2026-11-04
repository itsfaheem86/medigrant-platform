// The core API returns { message } on errors. The payments service returns a Spring ProblemDetail, whose text is in
// `detail`. RTK Query exposes either as error.data.
export function getErrorMessage(error: unknown): string {
  const data = (error as { data?: { message?: string | string[]; detail?: string } } | undefined)?.data;
  if (data?.message) return Array.isArray(data.message) ? data.message.join(', ') : data.message;
  if (data?.detail) return data.detail;
  return 'Something went wrong. Please try again.';
}
