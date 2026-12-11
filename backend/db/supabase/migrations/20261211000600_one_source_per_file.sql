-- Two confirmations of one upload at the same moment must make one source.
create unique index source_storage_path on source (storage_path) where storage_path is not null;
