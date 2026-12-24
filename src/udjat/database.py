# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""SQL Server connection and bronze namespace; no tables created implicitly."""
import os
import hashlib
import json
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import URL, create_engine, text

from .paths import ROOT, FILES


def get_engine():
    load_dotenv(ROOT / '.env')
    connection = os.getenv('SQLSERVER_CONNECTION_STRING')
    if connection:
        url = URL.create('mssql+pyodbc', query={'odbc_connect': connection})
    else:
        url = URL.create('mssql+pyodbc', host=os.getenv('SQLSERVER_HOST', 'localhost'),
                         database=os.getenv('SQLSERVER_DATABASE', 'Udjat'),
                         query={'driver': os.getenv('SQLSERVER_DRIVER', 'ODBC Driver 18 for SQL Server'),
                                'Trusted_Connection': 'yes', 'TrustServerCertificate': 'yes'})
    return create_engine(url, pool_pre_ping=True, connect_args={'timeout': 15})


def create_bronze_schema(engine):
    with engine.begin() as connection:
        connection.execute(text("IF SCHEMA_ID(N'bronze') IS NULL EXEC(N'CREATE SCHEMA bronze AUTHORIZATION dbo')"))
        return connection.execute(text("SELECT DB_NAME() AS database_name, name AS schema_name FROM sys.schemas WHERE name=N'bronze'" )).mappings().one()


def create_raw_documents(engine):
    """One document table, explicitly authorized, with no domain modeling."""
    create_bronze_schema(engine)
    with engine.begin() as connection:
        connection.execute(text('''
IF OBJECT_ID(N'bronze.raw_documents', N'U') IS NULL
BEGIN
    CREATE TABLE bronze.raw_documents (
        document_id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        museum_name NVARCHAR(250) NOT NULL,
        file_name NVARCHAR(260) NOT NULL,
        source_relative_path NVARCHAR(1000) NOT NULL,
        content_type VARCHAR(100) NOT NULL,
        content VARBINARY(MAX) NOT NULL,
        content_sha256 CHAR(64) NOT NULL,
        byte_length BIGINT NOT NULL,
        source_metadata NVARCHAR(MAX) NOT NULL,
        loaded_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_raw_documents_file_hash UNIQUE (file_name, content_sha256),
        CONSTRAINT CK_raw_documents_metadata CHECK (ISJSON(source_metadata)=1)
    );
END
'''))


def load_raw_documents(engine, files=None):
    """Store exact CSV bytes; the same filename/hash is idempotent, changes retain history."""
    files = list(files) if files is not None else sorted(FILES.glob('*/*_raw.csv'))
    files = [Path(p) for p in files if Path(p).parent.name != '_legacy']
    loaded = []
    create_raw_documents(engine)
    for path in files:
        content = path.read_bytes()
        digest = hashlib.sha256(content).hexdigest()
        manifest_path = path.parent / 'run_manifest.json'
        manifest = json.loads(manifest_path.read_text(encoding='utf-8')) if manifest_path.exists() else {}
        sources = []
        for source in sorted((path.parent / 'pages').glob('*.json')):
            page = json.loads(source.read_text(encoding='utf-8'))
            sources.append({k: v for k, v in page.items() if k != 'About'})
        metadata = {'manifest': manifest, 'pages': sources,
                    'legacy_provenance': not bool(sources), 'encoding': 'utf-8',
                    'source': 'English Wikipedia'}
        params = {'museum': manifest.get('museum', path.parent.name), 'file': path.name,
                  'path': path.relative_to(ROOT).as_posix(), 'content': content,
                  'hash': digest, 'length': len(content),
                  'metadata': json.dumps(metadata, ensure_ascii=False)}
        with engine.begin() as connection:
            # Lock the unique-key range for concurrent reruns.
            connection.execute(text('''
IF NOT EXISTS (SELECT 1 FROM bronze.raw_documents WITH (UPDLOCK, HOLDLOCK)
               WHERE file_name=:file AND content_sha256=:hash)
BEGIN
INSERT INTO bronze.raw_documents
    (museum_name,file_name,source_relative_path,content_type,content,content_sha256,byte_length,source_metadata)
VALUES (:museum,:file,:path,'text/csv; charset=utf-8',:content,:hash,:length,:metadata)
END
ELSE
BEGIN
    UPDATE bronze.raw_documents SET museum_name=:museum, source_metadata=:metadata,
        source_relative_path=:path
    WHERE file_name=:file AND content_sha256=:hash;
END
'''), params)
            saved = connection.execute(text('''SELECT document_id, content, byte_length
FROM bronze.raw_documents WHERE file_name=:file AND content_sha256=:hash'''), params).one()
            if bytes(saved.content) != content or saved.byte_length != len(content):
                raise RuntimeError(f'Bronze round-trip verification failed: {path.name}')
            loaded.append({'document_id': saved.document_id, 'file': path.name,
                           'bytes': len(content), 'sha256': digest, 'verified': True})
    return loaded
