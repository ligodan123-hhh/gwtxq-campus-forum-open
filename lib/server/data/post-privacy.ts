/** Keep ownership available to server code while omitting identity from API JSON. */
export function redactAnonymousPostIdentity<T extends {
  anonymous: boolean;
  authorId: string;
  author: { id: string; handle: string; profileHref?: string };
}>(post: T): T {
  if (!post.anonymous) return post;
  if (Object.getOwnPropertyDescriptor(post, "authorId")?.enumerable !== false) {
    Object.defineProperty(post, "authorId", {
      value: post.authorId,
      enumerable: false,
      configurable: true,
      writable: true,
    });
  }
  post.author.id = "";
  post.author.handle = "";
  post.author.profileHref = "";
  return post;
}
