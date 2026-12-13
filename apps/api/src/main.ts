import { createApplication } from "./app";
async function bootstrap() {
  const app = await createApplication();
  app.enableShutdownHooks();
  await app.listen(
    Number(process.env.PORT ?? 3000),
    process.env.HOST ?? "127.0.0.1",
  );
  console.log("API sẵn sàng trên localhost:3000");
}
bootstrap().catch(() => {
  console.error("Không khởi động được API. Kiểm tra cấu hình backend.");
  process.exitCode = 1;
});
