// Runs before the page is drawn, so a chosen theme does not flash. With none chosen, the system's is used (salon.css).
try {
  const chosen = localStorage.getItem("theme");
  if (chosen === "light" || chosen === "dark") document.documentElement.dataset.theme = chosen;
} catch { /* a browser that keeps nothing follows the system */ }
