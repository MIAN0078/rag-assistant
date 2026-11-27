from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    internal_api_key: str
    llm_api_key: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    embedding_model: str = "BAAI/bge-small-en-v1.5"  # 384 dimensions
    chunk_size: int = 900
    chunk_overlap: int = 150
    top_k: int = 5
    # Cosine similarity cutoff. Is se kam score = "useful evidence nahi mila"
    min_score: float = 0.5
    history_messages: int = 6

    class Config:
        env_file = ".env"


settings = Settings()