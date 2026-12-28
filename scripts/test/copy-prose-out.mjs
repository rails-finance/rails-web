// The markup without its copy buttons (components/shared/copy-prose.tsx): a
// capture taken before ui-jobs 1240 has none, and the button is no part of the words.
export const withoutCopy = (html) =>
  html.replace(
    /<div class="flex h-4 items-center text-xs [^"]*"><button\b[^>]*data-copy-prose=""[^>]*>.*?<\/button><span\b[^>]*data-copy-prose-said=""[^>]*><\/span><\/div>/g,
    "",
  );
