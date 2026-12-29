// Match the raw portal path before URL parsing can resolve dot segments or escapes.
export const isPortalLink = (url: string) =>
  typeof url === "string" &&
  url.length <= 2048 &&
  !/[\s\u0000-\u001f\u007f\\<>"`]/.test(url) &&
  /^https:\/\/alumnx\.com\/jobs\/[a-zA-Z0-9_-]+\/?(?:[?#].*)?$/.test(url)
