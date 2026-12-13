// THEME: the light / dark button in the top bar. Both pages use this file.
// The colours themselves are at the top of site.css: one list for light, one for dark.

const DEFAULT_THEME = "light";

// Switch the page to "light" or "dark". site.css reads this word from <html data-theme="...">.
function showTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

// The visitor's last choice is kept in the browser, so it survives a reload
function savedTheme() {
  try {
    return localStorage.getItem("theme") || DEFAULT_THEME;
  } catch (error) {
    return DEFAULT_THEME; // some private windows do not allow saving
  }
}

function switchTheme() {
  const newTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  showTheme(newTheme);
  try {
    localStorage.setItem("theme", newTheme);
  } catch (error) {
    // not saved, but the page has changed colour all the same
  }
}

// This file is loaded before the page is drawn, so a dark page never flashes white first
showTheme(savedTheme());
