const fs = require("node:fs");
const { join } = require("node:path");
const name = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.md$/;
function archive(root) {
  const dir = join(root, "Meetings");
  const file = (id) => {
    if (!name.test(id) || typeof id !== "string")
      throw Error("Invalid meeting");
    return join(dir, id);
  };
  const read = (id) => {
    const path = file(id);
    if (!fs.lstatSync(path).isFile()) throw Error("Not a meeting");
    return fs.readFileSync(path, "utf8");
  };
  return {
    dir,
    read,
    list(query = "") {
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((f) => f.isFile() && name.test(f.name))
        .map((f) => f.name)
        .sort()
        .reverse()
        .filter(
          (id) =>
            !query ||
            id.includes(query) ||
            read(id).toLowerCase().includes(query.toLowerCase()),
        );
    },
    remove(id) {
      fs.unlinkSync(file(id));
    },
    write(id, text) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const path = file(id);
      const tmp = path + "." + process.pid + ".tmp";
      try {
        fs.writeFileSync(tmp, text, { mode: 0o600, flag: "wx", flush: true });
        fs.renameSync(tmp, path);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
      return path;
    },
  };
}
module.exports = { archive };
