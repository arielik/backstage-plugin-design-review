exports.up = async knex => {
  await knex.schema.createTable('design_review_folders', table => {
    table.comment('Last good read of each folder on a default branch');
    table.string('url', 1024).primary();
    table.string('repo', 512).notNullable().index();
    table.text('folder').notNullable().comment('The folder, as JSON');
    table.string('etag', 255).nullable();
    table.string('fingerprint', 64).nullable();
    table.text('documents', 'longtext').notNullable();
    table.integer('skipped').notNullable().defaultTo(0);
    table.string('last_success_at', 32).nullable();
    table.text('error').nullable();
  });
  await knex.schema.createTable('design_review_requests', table => {
    table.comment('Documents in open change requests');
    table.string('key', 512).primary();
    table.string('provider', 255).notNullable().index();
    table.string('head_sha', 128).notNullable();
    table.string('fingerprint', 64).notNullable();
    table.text('documents', 'longtext').notNullable();
    table.text('contents', 'longtext').notNullable();
  });
  await knex.schema.createTable('design_review_providers', table => {
    table.string('name', 255).primary();
    table.string('last_success_at', 32).nullable();
    table.text('errors').notNullable();
  });
  await knex.schema.createTable('design_review_first_seen', table => {
    table.comment('When a document was first read as Draft or Proposed');
    table.string('id', 1024).primary();
    table.string('first_seen_at', 32).notNullable();
  });
};

exports.down = async knex => {
  await knex.schema.dropTable('design_review_first_seen');
  await knex.schema.dropTable('design_review_providers');
  await knex.schema.dropTable('design_review_requests');
  await knex.schema.dropTable('design_review_folders');
};
