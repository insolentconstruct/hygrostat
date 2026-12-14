// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// Extras groups start closed: open the one holding a control before using it.
export const showExtra = async (page, id) => {
  const toggle = page.locator(`.extra-group:has(#extra-${id}) h3 button`);
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
};
