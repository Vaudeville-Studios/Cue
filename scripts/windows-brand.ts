import { basename, join } from "node:path";
import { NtExecutable, NtExecutableResource, Resource } from "resedit";
import { brand } from "../src/shared/brand";
import { version } from "../package.json";

if (process.platform === "win32") {
  const { ELECTROBUN_BUILD_DIR: dir, ELECTROBUN_APP_NAME: app } = process.env;
  if (!dir || !app) throw Error("Expected an Electrobun build directory");
  const bundle = basename(dir).startsWith("dev-") ? app + "-dev" : app;
  for (const file of ["launcher.exe", "bun.exe"]) {
    const path = join(dir, bundle, "bin", file);
    const exe = NtExecutable.from(await Bun.file(path).arrayBuffer());
    const resources = NtExecutableResource.from(exe);
    const versions = Resource.VersionInfo.fromEntries(resources.entries);
    if (!versions.length) {
      const info = Resource.VersionInfo.createEmpty();
      info.lang = 1033;
      info.setProductVersion(version.split("-")[0]);
      versions.push(info);
    }
    for (const info of versions) {
      const languages = info.getAllLanguagesForStringValues();
      if (!languages.length) languages.push({ lang: 1033, codepage: 1200 });
      for (const language of languages)
        info.setStringValues(language, {
          FileDescription: brand.name,
          ProductName: brand.name,
          ProductVersion: version,
          CompanyName: brand.publisher,
        });
      info.outputToResourceEntries(resources.entries);
    }
    resources.outputResource(exe);
    await Bun.write(path, exe.generate());
  }
}
