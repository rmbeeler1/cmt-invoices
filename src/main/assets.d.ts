// The build inlines these files into the app: CSS as text, fonts and images
// as data URIs. Nothing is read from disk at run time.
declare module "*.css" {
  const text: string;
  export default text;
}
declare module "*.woff2" {
  const dataUri: string;
  export default dataUri;
}
declare module "*.png" {
  const dataUri: string;
  export default dataUri;
}
