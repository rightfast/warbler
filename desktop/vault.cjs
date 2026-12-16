const fs = require("node:fs");
function vault(file, storage) {
  const persistent =
    storage.isEncryptionAvailable() &&
    (process.platform !== "linux" ||
      ["gnome_libsecret", "kwallet", "kwallet5", "kwallet6"].includes(
        storage.getSelectedStorageBackend(),
      ));
  let data = {};
  let unlocked = persistent;
  if (persistent && fs.existsSync(file)) {
    try {
      data = JSON.parse(storage.decryptString(fs.readFileSync(file)));
    } catch {
      unlocked = false;
    }
  }
  return {
    persistent: unlocked,
    get: (key) => data[key],
    set(key, value) {
      const next = { ...data, [key]: value };
      if (unlocked) {
        const tmp = file + "." + require("node:crypto").randomUUID();
        fs.writeFileSync(tmp, storage.encryptString(JSON.stringify(next)), {
          mode: 0o600,
          flag: "wx",
        });
        fs.renameSync(tmp, file);
      }
      data = next;
    },
  };
}
module.exports = { vault };
