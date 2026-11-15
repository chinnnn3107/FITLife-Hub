'use strict';
const {query}=require('../../db/unitOfWork');
const {rows,camel}=require('../../shared/salesUtils');
exports.branches=async()=>rows(await query(null,'SELECT BranchID,BranchName FROM dbo.BRANCH ORDER BY BranchID'));
exports.members=async(q)=>{
  const filter='(@memberId IS NULL OR m.MemberID=@memberId) AND (@phone IS NULL OR m.PhoneNumber=@phone) AND m.FullName LIKE @q';
  const params={memberId:q.memberId??null,phone:q.phone??null,q:'%'+(q.q||'')+'%',skip:(q.page-1)*q.pageSize,pageSize:q.pageSize};
  const r=await query(null,`SELECT COUNT(*) AS Total FROM dbo.MEMBER m WHERE ${filter};
    SELECT m.MemberID,m.FullName,m.PhoneNumber,m.TierID,t.TierName,t.DiscountPercent,a.Status AS AccountStatus
    FROM dbo.MEMBER m JOIN dbo.MEMBER_TIER t ON t.TierID=m.TierID JOIN dbo.ACCOUNT a ON a.AccountID=m.AccountID
    WHERE ${filter} ORDER BY m.MemberID OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY`,params);
  return {data:r.recordsets[1].map(camel),total:r.recordsets[0][0].Total};
};
exports.trainers=async()=>rows(await query(null,"SELECT EmployeeID AS TrainerID,FullName FROM dbo.EMPLOYEE WHERE Role='PT' AND Status='Working' ORDER BY FullName"));
