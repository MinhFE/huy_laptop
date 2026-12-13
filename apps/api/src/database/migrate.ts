import type { PoolClient } from "pg";
export async function migrate(client: PoolClient) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(11032026)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const existing = await client.query(
      "SELECT version FROM schema_migrations WHERE version=1",
    );
    if (!existing.rowCount) {
      await client.query(`CREATE EXTENSION IF NOT EXISTS unaccent;
    CREATE TABLE dataset_sources(dataset_version text NOT NULL,id text NOT NULL,document jsonb NOT NULL,PRIMARY KEY(dataset_version,id));
    CREATE TABLE products(sku text PRIMARY KEY CHECK(sku ~ '^[A-Z0-9]+$'),brand text NOT NULL,model text NOT NULL,
      price_vnd bigint NOT NULL CHECK(price_vnd > 0 AND price_vnd <= 9007199254740991),stock_quantity integer NOT NULL CHECK(stock_quantity >= 0),
      active boolean NOT NULL DEFAULT true,deleted boolean NOT NULL DEFAULT false,record_version integer NOT NULL CHECK(record_version > 0),
      document jsonb NOT NULL,dataset_version text NOT NULL);
    CREATE INDEX products_public_price ON products(price_vnd,sku) WHERE active AND NOT deleted;
    INSERT INTO schema_migrations(version) VALUES(1);`);
    }
    const accounts = await client.query(
      "SELECT version FROM schema_migrations WHERE version=2",
    );
    if (!accounts.rowCount) {
      await client.query(`CREATE TABLE users(
     id uuid PRIMARY KEY, email text NOT NULL UNIQUE CHECK(email=lower(btrim(email)) AND length(email)<=254),
     name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120), password_hash text NOT NULL,
     phone text NOT NULL DEFAULT '' CHECK(length(phone)<=20), address text NOT NULL DEFAULT '' CHECK(length(address)<=500),
     role text NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin')),
     created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE user_sessions(
     token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX user_sessions_user ON user_sessions(user_id);
    CREATE INDEX user_sessions_expiry ON user_sessions(expires_at);
    INSERT INTO schema_migrations(version) VALUES(2);`);
    }
    const commerce = await client.query(
      "SELECT version FROM schema_migrations WHERE version=3",
    );
    if (!commerce.rowCount) {
      await client.query(`CREATE TABLE carts(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,revision integer NOT NULL DEFAULT 0 CHECK(revision>=0));
    CREATE TABLE cart_items(user_id uuid NOT NULL REFERENCES carts(user_id) ON DELETE CASCADE,sku text NOT NULL REFERENCES products(sku),quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 99),PRIMARY KEY(user_id,sku));
    CREATE TABLE orders(id text PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,recipient jsonb NOT NULL,total_vnd bigint NOT NULL CHECK(total_vnd>0 AND total_vnd<=9007199254740991),status text NOT NULL CHECK(status IN ('pending','confirmed','shipping','completed','cancelled')),created_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX orders_owner_date ON orders(user_id,created_at DESC,id);
    CREATE TABLE order_items(order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,sku text NOT NULL REFERENCES products(sku),quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 99),unit_price bigint NOT NULL CHECK(unit_price>0 AND unit_price<=9007199254740991),snapshot jsonb NOT NULL,PRIMARY KEY(order_id,sku));
    CREATE TABLE payments(order_id text PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,amount_vnd bigint NOT NULL CHECK(amount_vnd>0 AND amount_vnd<=9007199254740991),status text NOT NULL CHECK(status IN ('paid','refunded')),created_at timestamptz NOT NULL DEFAULT now(),refunded_at timestamptz);
    CREATE TABLE order_events(id bigserial PRIMARY KEY,order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,from_status text,to_status text NOT NULL,actor_id uuid NOT NULL REFERENCES users(id),reason text CHECK(length(reason)<=500),created_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX order_events_order ON order_events(order_id,id);
    CREATE TABLE stock_movements(order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,sku text NOT NULL REFERENCES products(sku),kind text NOT NULL CHECK(kind IN ('sale','restock')),quantity integer NOT NULL CHECK(quantity>0),actor_id uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(order_id,sku,kind));
    CREATE TABLE checkout_requests(user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,request_id uuid NOT NULL,fingerprint text NOT NULL,status_code integer NOT NULL,response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,request_id));
    INSERT INTO schema_migrations(version) VALUES(3);`);
    }
    const media = await client.query(
      "SELECT version FROM schema_migrations WHERE version=4",
    );
    if (!media.rowCount) {
      await client.query(`CREATE TABLE product_media(
    id uuid PRIMARY KEY,owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
    product_sku text REFERENCES products(sku),filename text NOT NULL,
    bytes bytea NOT NULL CHECK(octet_length(bytes)>0 AND octet_length(bytes)<=5242880),
    created_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX product_media_pending ON product_media(owner_id,created_at) WHERE product_sku IS NULL;
    INSERT INTO schema_migrations(version) VALUES(4);`);
    }
    const reviews = await client.query(
      "SELECT version FROM schema_migrations WHERE version=5",
    );
    if (!reviews.rowCount) {
      await client.query(`CREATE TABLE product_source_reviews(
    id bigserial PRIMARY KEY,product_sku text NOT NULL REFERENCES products(sku),
    action text NOT NULL CHECK(action IN ('verify','reopen','invalidate')),
    actor_id uuid REFERENCES users(id) ON DELETE SET NULL,actor_name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),product_version integer NOT NULL CHECK(product_version>0),
    technical_fingerprint text NOT NULL CHECK(technical_fingerprint ~ '^[a-f0-9]{64}$'),
    checklist jsonb NOT NULL,note text NOT NULL CHECK(length(btrim(note)) BETWEEN 1 AND 5000),snapshot jsonb NOT NULL);
    CREATE INDEX product_source_reviews_latest ON product_source_reviews(product_sku,id DESC);
    INSERT INTO schema_migrations(version) VALUES(5);`);
    }
    const ranking = await client.query(
      "SELECT version FROM schema_migrations WHERE version=6",
    );
    if (!ranking.rowCount) {
      await client.query(`CREATE TABLE ranking_parameters(
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),document jsonb NOT NULL);
    CREATE TABLE ranking_runs(
     id uuid PRIMARY KEY,session_id uuid NOT NULL,created_at timestamptz NOT NULL,
     algorithm_version text NOT NULL,snapshot jsonb NOT NULL);
    CREATE INDEX ranking_runs_session ON ranking_runs(session_id,created_at,id);
    INSERT INTO schema_migrations(version) VALUES(6);`);
    }
    const advisor = await client.query(
      "SELECT version FROM schema_migrations WHERE version=7",
    );
    if (!advisor.rowCount) {
      await client.query(`CREATE TABLE advisor_sessions(
    id uuid PRIMARY KEY,token_hash text UNIQUE NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),
    auth_binding text NOT NULL,expires_at timestamptz NOT NULL,revoked_at timestamptz,
    revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),needs jsonb,pending_needs jsonb,
    messages jsonb NOT NULL DEFAULT '[]',result jsonb,chat_status text,clarifications integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX advisor_session_expiry ON advisor_sessions(expires_at);
    CREATE TABLE advisor_requests(
     session_id uuid NOT NULL REFERENCES advisor_sessions(id),request_id uuid NOT NULL,
     fingerprint text NOT NULL,status text NOT NULL CHECK(status IN ('pending','complete','discarded')),
     response jsonb,ai jsonb,created_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY(session_id,request_id));
    CREATE TABLE advisor_ai_daily(day date PRIMARY KEY,calls integer NOT NULL CHECK(calls>=0));
    INSERT INTO schema_migrations(version) VALUES(7);`);
    }
    const approvalLabels = await client.query(
      "SELECT version FROM schema_migrations WHERE version=8",
    );
    if (!approvalLabels.rowCount) {
      // Only the known external R3 approvals are affected. Keep actor_id null
      // and leave historical ranking snapshots and their checksums unchanged.
      await client.query(
        `UPDATE product_source_reviews
         SET actor_name=replace(actor_name, ' qua Codex', ''),
             note=replace(note, ' qua Codex', '')
         WHERE actor_id IS NULL AND actor_name=$1 AND note LIKE $2`,
        [
          "Người phụ trách dự án — phê duyệt R3 qua Codex",
          "Người phụ trách đã trả lời%qua Codex;%",
        ],
      );
      await client.query(
        `UPDATE ranking_parameters
         SET document=jsonb_set(document, '{acceptance,basis}',
           to_jsonb(replace(document#>>'{acceptance,basis}', ' qua Codex', '')))
         WHERE singleton=true AND document#>>'{acceptance,basis}' LIKE $1`,
        ["Người phụ trách phê duyệt qua Codex:%"],
      );
      await client.query("INSERT INTO schema_migrations(version) VALUES(8)");
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
