const { withAppBuildGradle } = require("@expo/config-plugins");

/**
 * Signs release builds with the Play upload key from apps/mobile/credentials/keystore.properties
 * (gitignored; storeFile is relative to that folder). It lives outside android/ because prebuild
 * regenerates android/ and deletes anything in it.
 */
const LOAD = `def keystorePropertiesFile = rootProject.file("../credentials/keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

android {`;

const RELEASE_CONFIG = `        release {
            if (keystorePropertiesFile.exists()) {
                storeFile new File(keystorePropertiesFile.parentFile, keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {`;

const GUARD = `
gradle.taskGraph.whenReady { graph ->
    def buildingRelease = graph.allTasks.any { task ->
        task.project == project && task.name.toLowerCase().contains("release")
    }
    if (buildingRelease && !keystorePropertiesFile.exists()) {
        throw new GradleException("Missing apps/mobile/credentials/keystore.properties. Release builds must be signed with the upload keystore.")
    }
}
`;

function replaceOnce(contents, find, replacement) {
  if (!contents.includes(find)) {
    throw new Error(`withReleaseSigning could not find: ${find.split("\n")[0]}`);
  }
  return contents.replace(find, replacement);
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;
    if (contents.includes("keystorePropertiesFile")) return config;

    contents = replaceOnce(contents, "\nandroid {", `\n${LOAD}`);
    contents = replaceOnce(contents, "    }\n    buildTypes {", RELEASE_CONFIG);
    contents = replaceOnce(
      contents,
      "signingConfig signingConfigs.debug\n            def enableShrinkResources",
      "signingConfig keystorePropertiesFile.exists() ? signingConfigs.release : signingConfigs.debug\n            def enableShrinkResources",
    );
    config.modResults.contents = contents + GUARD;
    return config;
  });
};
