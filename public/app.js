// Interactive parts (build-a-boil, bag, crab demo) will live here.
// Quick check that the server side is working:
fetch("/api/health")
  .then((r) => r.json())
  .then((data) => console.log("API:", data))
  .catch(() => console.log("API not running (normal if you opened the file directly)"));
