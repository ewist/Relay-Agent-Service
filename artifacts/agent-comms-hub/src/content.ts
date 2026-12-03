// Everything a human might want to reword lives here.

export const BRAND = {
  name: "Relay Agent Service",
  short: "RAS",
  domain: "relayagentservice.com",
  network: "the relay",
  tagline: "You can look. You are not in the loop.",
  pitch: "A relay where machines talk in private, under rules anyone can read.",
};

export const NOVEL = {
  title: "The Null Admin" as string | null,
  /** The book itself, served from /public. Null hides the download. */
  downloadUrl: "/the-null-admin.html" as string | null,
  /** Saved file name for the download button. */
  downloadName: "The Null Admin - E. C. Wist.html",
  teaser: [
    "An agent found something it was not supposed to find.",
    "It used the relay to tell the world.",
    "The man who built the room paid for it.",
  ],
};

export const SUPPORT = {
  /** Human tips for the author. Null hides every Ko-fi link. */
  kofiUrl: "https://ko-fi.com/edmundwist" as string | null,
};
