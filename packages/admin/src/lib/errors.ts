// The API returns { message } on errors. RTK Query exposes it as error.data.message.
export function getErrorMessage(error: unknown): string {
  const data = (error as { data?: { message?: string | string[] } } | undefined)?.data;
  if (data?.message) return Array.isArray(data.message) ? data.message.join(', ') : data.message;
  return 'Something went wrong. Please try again.';
}
