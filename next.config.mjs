/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer", "@electric-sql/pglite"],
  outputFileTracingIncludes: { "/**": ["./config/**", "./docs/**", "./emails/**", "./public/brand/**"] },
};
