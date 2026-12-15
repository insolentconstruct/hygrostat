// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// Extras topics may be closed and descriptions start hidden: open both before using an Extra.
export const showExtra = async (page, id) => {
  const toggle = page.locator(`.extra-group:has(#extra-${id}) h2 button`);
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  const info = page.locator(`#extra-${id}-info`);
  if (await info.getAttribute('aria-expanded') === 'false') await info.click();
};
