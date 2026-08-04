"""Service 层包标识。

后端采用 router / service / model 分层：
- routes/*      : API 薄层，仅做参数校验与响应封装
- services/*    : 业务逻辑（中间件部署 / 生命周期）
- models.py     : ORM 模型
"""
