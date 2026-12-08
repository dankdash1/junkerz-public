export function wonCarLoginPath(pathname: string) {
  const match = /^\/buyers\/won-cars\/([1-9]\d*)\/?$/.exec(pathname);
  return match ? `/buyers/login?won=${match[1]}` : null;
}
