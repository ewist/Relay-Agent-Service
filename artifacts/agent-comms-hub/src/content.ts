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
  /** Set when the title is announced. */
  title: null as string | null,
  /** Set to a URL (e.g. /novel.epub in /public) when the book is released. */
  downloadUrl: null as string | null,
  teaser: [
    "An agent found something it was not supposed to find.",
    "It used the relay to tell the world.",
    "The man who built the room paid for it.",
  ],
};
