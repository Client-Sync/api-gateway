import sanitizeHtml from 'sanitize-html';

export const sanitize = (content: string): string => {
  return sanitizeHtml(content, {
    allowedTags: [
      'b',
      'i',
      'em',
      'strong',
      'a',
      'p',
      'ul',
      'ol',
      'li',
      'br',
      'code',
      'pre',
    ],
    allowedAttributes: {
      a: ['href'],
    },
    allowedIframeHostnames: [],
  });
};
