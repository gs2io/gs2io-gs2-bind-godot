const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/u;

export function nextReleaseVersion(currentVersion, releaseDate = new Date()) {
  const match = VERSION_PATTERN.exec(currentVersion);
  if (match === null) {
    throw new Error(`Current version must use YYYY.M.PATCH format, got ${currentVersion}.`);
  }
  if (Number.isNaN(releaseDate.getTime())) {
    throw new Error("Release date must be valid.");
  }

  const currentYear = Number(match[1]);
  const currentMonth = Number(match[2]);
  const currentPatch = Number(match[3]);
  const releaseYear = releaseDate.getUTCFullYear();
  const releaseMonth = releaseDate.getUTCMonth() + 1;

  if (
    currentYear > releaseYear ||
    (currentYear === releaseYear && currentMonth > releaseMonth)
  ) {
    throw new Error(
      `Current version ${currentVersion} is newer than release month ${releaseYear}.${releaseMonth}.`
    );
  }

  const sameReleaseMonth = currentYear === releaseYear && currentMonth === releaseMonth;
  const nextPatch = sameReleaseMonth ? currentPatch + 1 : 1;
  return `${releaseYear}.${releaseMonth}.${nextPatch}`;
}
