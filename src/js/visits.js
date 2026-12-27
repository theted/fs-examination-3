// Counts the page view on the shared visit counter, without cookies. A file of
// its own because the security policy allows no inline scripts, and only on the
// live site, so that tests and local builds send nothing.
if (location.hostname === 'pwd.sundbergsolutions.se') {
  new Image().src = `https://visits.sundbergsolutions.se/v.gif?s=pwd&r=${encodeURIComponent(document.referrer)}`
}
