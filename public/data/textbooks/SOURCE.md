# 教材词表来源

- 人教版词表来自 MIT 开源项目 `cyforkk/pep-english-words`，原始来源标注为 `lilinji/English 人教版 xlsx`。初中为经典版 Go for it!，高中为人教版 2019 版。
- 北师大版单元目录和词条来自北京师范大学出版社公开教材中的 `Vocabulary in Each Unit` 页面，选用初中 2024/2025/2026 版及高中 2019 版现行教材，共 45 个真实单元。
- MIT 开源项目 `C3H3-AI/vocab-wordbank` 的 `sources/lilinji` 目录用于补齐音标和释义；无法确认单元归属的源词条保留在各册“整册补充词汇”，不按主题或页数强行拆分。
- 教材封面从电子课本公开索引获取，仅用于自用学习应用的书籍识别。
- 导入脚本为 `scripts/import-bnu-textbooks.py`，单元词表核验数据位于 `scripts/data/bnu-unit-wordlists.json`。原始 XLSX、出版社扫描页和 OCR 工作文件均不入库，生成结果位于本目录。
