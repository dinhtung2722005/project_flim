/** Image-only reference. Legacy public IDs use the existing default cloud. */
export function cloudinaryImageUrl(
  reference: string | undefined,
  defaultCloud: string | undefined,
  width = 480,
): string | undefined {
  if (
    !reference ||
    reference.length > 500 ||
    !/^[a-zA-Z0-9_./-]+$/.test(reference) ||
    !Number.isSafeInteger(width) ||
    width < 1 ||
    width > 4096
  ) return undefined;
  const segments = reference.split("/");
  let cloud = defaultCloud;
  let publicId = segments;
  if (segments[0] === "cloudinary-image") {
    if (segments.length < 3) return undefined;
    cloud = segments[1];
    publicId = segments.slice(2);
  }
  if (
    !cloud ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(cloud) ||
    publicId.some((segment) => !segment || segment === "." || segment === "..")
  ) return undefined;
  return (
    "https://res.cloudinary.com/" +
    encodeURIComponent(cloud) +
    "/image/upload/f_auto,q_auto,w_" +
    width +
    "/" +
    publicId.map(encodeURIComponent).join("/")
  );
}
