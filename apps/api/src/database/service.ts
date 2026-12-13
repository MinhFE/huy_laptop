import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { createPool } from "./connection";

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly pool = createPool();
  async onApplicationShutdown() {
    await this.pool.end();
  }
}
